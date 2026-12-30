"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useTreeCode from "@/hooks/queries/use-tree-code";

type TreeCodeProps = { treeId: string };

const TreeCode = ({ treeId }: TreeCodeProps) => {
  const { data, isLoading } = useTreeCode({ treeId });
  const [copied, setCopied] = useState(false);

  const code = data?.code ? data.code.slice(-6).toUpperCase() : "";

  async function copyCode() {
    if (!code) return;

    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("Tree Code copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy Tree Code. Select and copy it manually.");
    }
  }

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading Tree Code"
        className="flex flex-col rounded-lg border border-border bg-background p-3 gap-2.5"
      >
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="h-8 w-32 rounded-md" />
        <Skeleton className="h-3 w-full rounded-md" />
      </div>
    );
  }

  if (!code) {
    return (
      <div className="flex flex-col rounded-lg border border-border bg-background p-3 gap-1">
        <p className="font-sans text-xs font-bold text-muted-foreground">
          Tree Code
        </p>
        <p className="text-sm text-muted-foreground">
          Tree Code is unavailable right now.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col rounded-lg border border-border bg-background p-3 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-sans text-xs font-bold text-muted-foreground">
          Tree Code
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          onClick={() => void copyCode()}
        >
          {copied ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy Code"}
        </Button>
      </div>
      <p className="font-mono text-2xl font-bold text-foreground tabular-nums">
        {code}
      </p>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Show this 6-character Tree Code visibly beside the Tree in your Tree
        Evidence so nearby Users can confirm it during Tree Verification.
      </p>
    </div>
  );
};

export default TreeCode;
