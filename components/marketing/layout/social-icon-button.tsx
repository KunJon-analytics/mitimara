import type { ComponentType } from "react";
import Link from "next/link";
import type { LucideProps } from "lucide-react";

import type { Social } from "@/config/socials";
import { Telegram, Twitter } from "@/components/common/social-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SOCIAL_ICONS: Record<Social["icon"], ComponentType<LucideProps>> = {
  telegram: Telegram,
  twitter: Twitter,
};

export function SocialIconButton({
  href,
  title,
  icon,
  className,
}: Social & { className?: string }) {
  const Icon = SOCIAL_ICONS[icon];

  return (
    <Button
      asChild
      size="icon"
      variant="outline"
      className={cn("size-10", className)}
    >
      <Link href={href} target="_blank" rel="noreferrer">
        <span className="sr-only">{title}</span>
        <Icon className="size-4" aria-hidden="true" />
      </Link>
    </Button>
  );
}
