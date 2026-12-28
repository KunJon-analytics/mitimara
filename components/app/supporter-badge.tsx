import { HeartHandshake } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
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
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-[var(--depot-green)]/40 bg-[var(--depot-calico-band)] px-2 py-1 font-display text-[10px] font-bold uppercase leading-none tracking-[0.06em] text-[var(--depot-calico-ink)] [&_svg]:size-3 [&_svg]:shrink-0 dark:border-[#ffd200]/45 dark:bg-[#09271f] dark:text-[var(--depot-yellow)]",
          compact && "px-1.5 py-0.5",
          className,
        )}
      >
        <HeartHandshake aria-hidden="true" />
        {label}
      </span>
    );
  }

  return (
    <StatusBadge
      tone="success"
      icon={<HeartHandshake aria-hidden="true" />}
      className={cn(
        compact && "px-1.5 py-0.5 text-[10px] [&_svg]:size-3",
        className,
      )}
    >
      {label}
    </StatusBadge>
  );
}

export default SupporterBadge;
