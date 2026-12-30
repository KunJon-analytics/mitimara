import { ChevronLeft } from "lucide-react";
import type { LinkProps } from "next/link";
import Link from "next/link";

interface BackButtonProps extends LinkProps {
  children?: React.ReactNode;
}

export const BackButton = ({ href, children }: BackButtonProps) => {
  return (
    <Link
      href={href}
      className="not-prose mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      <span>{children || "Back to Blog"}</span>
    </Link>
  );
};
