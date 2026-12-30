import { HeartHandshake } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type SupporterBadgeProps = {
  variant?: "app" | "public";
  compact?: boolean;
  className?: string;
};

export function SupporterBadge({
  variant = "app",
  compact = false,
  className,
}: SupporterBadgeProps) {
  const label = "Supporter";

  if (variant === "public") {
    return (
      <Badge
        variant="pi"
        className={cn(
          "gap-1.5 whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
          compact && "px-2 py-0.5 text-xs [&_svg]:size-3",
          className,
        )}
      >
        <HeartHandshake aria-hidden="true" />
        {label}
      </Badge>
    );
  }

  return (
    <StatusBadge
      tone="success"
      icon={<HeartHandshake aria-hidden="true" />}
      className={cn(
        compact && "px-2 py-0.5 text-xs [&_svg]:size-3",
        className,
      )}
    >
      {label}
    </StatusBadge>
  );
}

export default SupporterBadge;
