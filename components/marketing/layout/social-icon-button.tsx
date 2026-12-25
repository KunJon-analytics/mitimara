import Link from "next/link";

import type { Social } from "@/config/socials";
import { Icons } from "@/components/common/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SocialIconButton({
  href,
  title,
  icon,
  className,
}: Social & { className?: string }) {
  const Icon = Icons[icon];

  return (
    <Button
      asChild
      size="icon"
      variant="outline"
      className={cn(
        "h-10 w-10 rounded-none border-[var(--depot-yellow)]/45 bg-transparent text-[var(--depot-calico)] shadow-none hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)] focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]",
        className
      )}
    >
      <Link href={href} target="_blank" rel="noreferrer">
        <span className="sr-only">{title}</span>
        <Icon className="h-4 w-4" />
      </Link>
    </Button>
  );
}
