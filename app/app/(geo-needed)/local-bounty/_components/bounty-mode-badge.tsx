import { Sprout, Timer } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import { cn } from "@/lib/utils";

type BountyModeBadgeProps = {
  mode?: LocalBountyMode | null;
  className?: string;
};

export function BountyModeBadge({ mode, className }: BountyModeBadgeProps) {
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 border-border bg-muted text-foreground",
        isSurvivalEscrow && "border-primary/30 bg-primary/10 text-primary",
        className,
      )}
    >
      {isSurvivalEscrow ? (
        <Timer className="size-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Sprout className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      {isSurvivalEscrow ? "Living Forest · Survival Escrow" : "Quick Planting"}
    </Badge>
  );
}
