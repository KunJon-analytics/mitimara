"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";

import GuideProse from "@/components/app/guide-prose";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type InfoPopoverProps = {
  title?: string;
  label: string;
  children: ReactNode;
  docsHref?: string;
  docsLabel?: string;
  triggerLabel?: string;
  align?: "start" | "center" | "end";
  className?: string;
};

export function InfoPopover({
  title,
  label,
  children,
  docsHref,
  docsLabel,
  triggerLabel,
  align = "center",
  className,
}: InfoPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={triggerLabel ? undefined : label}
          className={cn(
            "shrink-0 gap-1.5 text-muted-foreground hover:text-foreground",
            triggerLabel
              ? "min-h-11 sm:min-h-9 px-2 text-xs"
              : "size-11 sm:size-9 p-0",
          )}
        >
          <CircleHelp
            className="size-4"
            aria-hidden="true"
            data-icon={triggerLabel ? "inline-start" : undefined}
          />
          {triggerLabel ? <span>{triggerLabel}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className={cn(
          "flex w-72 flex-col gap-1.5 border-border bg-popover p-3 text-xs leading-relaxed text-muted-foreground shadow-none sm:w-80",
          className,
        )}
      >
        {title ? (
          <p className="mb-1 font-medium text-foreground">{title}</p>
        ) : null}
        <div className="flex flex-col gap-1.5">{children}</div>
        {docsHref ? (
          <Link
            href={docsHref}
            className="mt-1 inline-flex font-medium text-foreground underline underline-offset-2 hover:text-primary"
          >
            {docsLabel ?? "Read full rules"}
          </Link>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

type InfoDrawerProps = {
  title: string;
  description?: string;
  triggerLabel?: string;
  triggerAriaLabel?: string;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  children: ReactNode;
};

export function InfoDrawer({
  title,
  description,
  triggerLabel,
  triggerAriaLabel,
  triggerVariant = "outline",
  triggerSize = "sm",
  children,
}: InfoDrawerProps) {
  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          variant={triggerVariant}
          size={triggerSize}
          aria-label={triggerAriaLabel}
          className="min-h-11 gap-1.5 text-muted-foreground hover:text-foreground sm:min-h-9"
        >
          <CircleHelp
            className="size-4"
            aria-hidden="true"
            data-icon="inline-start"
          />
          {triggerLabel ?? "How it works"}
        </Button>
      </CredenzaTrigger>
      <CredenzaContent className="sm:max-w-2xl">
        <CredenzaHeader>
          <CredenzaTitle>{title}</CredenzaTitle>
          <CredenzaDescription
            className={description ? undefined : "sr-only"}
          >
            {description ?? title}
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody>
          <GuideProse>{children}</GuideProse>
        </CredenzaBody>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              Close
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}

type CollapsibleSectionProps = {
  title: string;
  summary?: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
};

export function CollapsibleSection({
  title,
  summary,
  badge,
  defaultOpen = false,
  children,
  className,
}: CollapsibleSectionProps) {
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue={defaultOpen ? "section" : undefined}
      className={cn(
        "rounded-lg border border-border bg-card text-card-foreground",
        className,
      )}
    >
      <AccordionItem value="section" className="border-b-0">
        <AccordionTrigger className="gap-2 px-4 py-3 text-sm font-medium text-foreground hover:no-underline">
          <span className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left sm:flex-row sm:items-center sm:gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span>{title}</span>
              {badge}
            </span>
            {summary ? (
              <span className="text-xs font-normal text-muted-foreground">
                {summary}
              </span>
            ) : null}
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-4 pb-4 pt-1 text-sm">
          {children}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
