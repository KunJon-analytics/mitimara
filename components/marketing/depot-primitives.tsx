import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export const depotPrimaryBtnClass =
  "depot-bias rounded-none border border-[#0b2d23]/20 bg-[var(--depot-yellow)] px-6 py-3 h-auto min-h-11 font-bold tracking-[0.06em] text-[var(--depot-yellow-ink)] shadow-none hover:bg-[var(--depot-yellow-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green)] depot-label text-sm";

export const depotPrimaryBtnOnCalicoClass =
  "depot-bias rounded-none border border-[#0b2d23]/25 bg-[var(--depot-yellow)] px-6 py-3 h-auto min-h-11 font-bold tracking-[0.06em] text-[var(--depot-yellow-ink)] shadow-none hover:bg-[var(--depot-yellow-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-calico)] depot-label text-sm";

export const depotOutlineOnCalicoBtnClass =
  "depot-bias rounded-none border-[1.5px] border-[var(--depot-green)] bg-transparent px-6 py-3 h-auto min-h-11 font-bold tracking-[0.06em] text-[var(--depot-green)] shadow-none hover:bg-[var(--depot-green)] hover:text-[var(--depot-yellow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-calico)] depot-label text-sm";

export const depotOutlineOnGreenBtnClass =
  "depot-bias rounded-none border-[1.5px] border-[var(--depot-yellow)] bg-transparent px-6 py-3 h-auto min-h-11 font-bold tracking-[0.06em] text-[var(--depot-yellow)] shadow-none hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green)] depot-label text-sm";

export const depotOutlineAdaptiveBtnClass =
  "depot-bias rounded-none border-[1.5px] border-[var(--depot-green)] bg-transparent px-5 py-2.5 h-auto min-h-10 font-bold tracking-[0.06em] text-[var(--depot-green)] shadow-none hover:bg-[var(--depot-green)] hover:text-[var(--depot-yellow)] dark:border-[var(--depot-yellow)] dark:text-[var(--depot-yellow)] dark:hover:bg-[var(--depot-yellow)] dark:hover:text-[var(--depot-yellow-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 depot-label text-xs sm:text-sm";

export function DepotButtonLabel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center justify-center gap-2", className)}>
      {children}
    </span>
  );
}

type DepotCourseProps = {
  id?: string;
  tone?: "calico" | "green" | "deep" | "prose";
  seamTop?: boolean;
  className?: string;
  children: ReactNode;
};

export function DepotCourse({
  id,
  tone = "calico",
  seamTop = true,
  className,
  children,
}: DepotCourseProps) {
  const toneClass =
    tone === "green"
      ? "depot-weave-green text-[var(--depot-on-green)]"
      : tone === "deep"
        ? "bg-[var(--depot-green-deep)] text-[var(--depot-on-green)]"
        : tone === "prose"
          ? "bg-[var(--depot-calico)] text-[var(--depot-calico-ink)] dark:bg-[var(--depot-prose-bg)] dark:text-[var(--depot-prose-ink)]"
          : "depot-weave-calico text-[var(--depot-calico-ink)]";

  const seamClass =
    tone === "green" || tone === "deep"
      ? "depot-seam-on-green"
      : tone === "prose"
        ? "depot-seam-on-calico depot-seam-on-calico-adaptive"
        : "depot-seam-on-calico";

  return (
    <section id={id} className={cn("relative w-full overflow-x-clip", toneClass)}>
      {seamTop ? <div aria-hidden="true" className={seamClass} /> : null}
      <div className={cn("px-4 py-10 sm:px-8 sm:py-14 lg:px-12", className)}>
        {children}
      </div>
    </section>
  );
}

const EYELET_COUNT = 80;

export function DepotEyeletRail() {
  return (
    <aside
      aria-hidden="true"
      className="relative flex w-7 shrink-0 flex-col items-center overflow-hidden border-r border-[var(--depot-rail-border)] bg-[var(--depot-rail-bg)] sm:w-10"
    >
      <div
        className="pointer-events-none absolute inset-y-0 right-1 border-r border-dashed border-[var(--depot-rail-stitch)] sm:right-1.5"
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center gap-16 overflow-hidden py-8">
        {Array.from({ length: EYELET_COUNT }).map((_, index) => (
          <svg
            key={index}
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4"
          >
            <circle
              cx="8"
              cy="8"
              r="6.25"
              className="fill-[#7c6a43] stroke-[#4b3e24] dark:fill-[#a1884e] dark:stroke-[#ffd200]/60"
              strokeWidth="1.25"
            />
            <circle
              cx="8"
              cy="8"
              r="3.2"
              className="fill-[#09271f] stroke-[#d8c493]/70 dark:fill-[#051410]"
              strokeWidth="0.75"
            />
          </svg>
        ))}
      </div>
    </aside>
  );
}
