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
      className="depot-label not-prose mb-6 inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-green)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] dark:text-[var(--depot-yellow)]"
    >
      <ChevronLeft className="h-4 w-4" />
      <span>{children || "Back to Blog"}</span>
    </Link>
  );
};
