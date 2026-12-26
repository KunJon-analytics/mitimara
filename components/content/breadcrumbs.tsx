import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type BreadcrumbLinkItem = {
  readonly label: string;
  readonly href?: string;
};

type BreadcrumbsProps = {
  items: readonly BreadcrumbLinkItem[];
  className?: string;
  tone?: "calico" | "adaptive";
};

export function Breadcrumbs({
  items,
  className,
  tone = "calico",
}: BreadcrumbsProps) {
  const linkClass =
    tone === "adaptive"
      ? "text-[var(--depot-calico-muted)] hover:text-[var(--depot-green)] dark:text-[var(--depot-prose-muted)] dark:hover:text-[var(--depot-yellow)]"
      : "text-[var(--depot-calico-muted)] hover:text-[var(--depot-green)]";

  const currentClass =
    tone === "adaptive"
      ? "text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]"
      : "text-[var(--depot-calico-ink)]";

  const sepClass =
    tone === "adaptive"
      ? "text-[var(--depot-calico-muted)]/70 dark:text-[var(--depot-prose-muted)]/70"
      : "text-[var(--depot-calico-muted)]/70";

  return (
    <nav aria-label="Breadcrumb" className={cn("not-prose mb-4", className)}>
      <ol className="depot-label m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs font-bold">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li
              key={`${item.label}-${idx}`}
              className="inline-flex min-w-0 items-center gap-1.5"
            >
              {idx > 0 ? (
                <ChevronRight
                  aria-hidden="true"
                  className={cn("h-3.5 w-3.5 shrink-0", sepClass)}
                />
              ) : null}
              {!isLast && item.href ? (
                <Link
                  href={item.href}
                  className={cn(
                    "underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)] dark:focus-visible:ring-[var(--depot-yellow)]",
                    linkClass,
                  )}
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={cn("truncate", currentClass)}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
