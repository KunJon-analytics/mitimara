"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Coins, MapPin, ShieldCheck } from "lucide-react";

import {
  CUTOFF_VERIFICATIONS,
  epochEconomyConfig,
  operationalPointsConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { cn } from "@/lib/utils";
import {
  DepotButtonLabel,
  DepotCourse,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";

type CourseStage = {
  code: string;
  label: string;
  summary: string;
  detail: string;
  actionLabel: string;
};

const stages: CourseStage[] = [
  {
    code: "01",
    label: "Plant & Snap",
    summary: `Use ${treeLogicConfig.minPlanterPoints} starter points`,
    detail: `Plant a real tree, lock its spot on the map, and add up to ${treeLogicConfig.maxNoOfTreeEvidences} live photos showing the tree and its short code. When neighbors confirm the planting, your ${treeLogicConfig.minPlanterPoints} starter points come back plus ${operationalPointsConfig.plantingRefill} more.`,
    actionLabel: "Next: Neighbor Check",
  },
  {
    code: "02",
    label: "Neighbor Check",
    summary: "Two matching checks confirm it",
    detail: `People nearby see the tree on the map and walk over to take a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m. Two matching checks confirm the tree. After ${verificationV2Config.localVerificationWindowDays} days without them, trusted community reviewers step in.`,
    actionLabel: "See Confirmed Tree",
  },
  {
    code: "03",
    label: "Tree Confirmed",
    summary: "90-day and one-year check-ins",
    detail:
      "A confirmed tree appears on the public map with its photos and pinned location. Return at 90 days and at one year to show it is still alive and earn more reward shares.",
    actionLabel: "See How Payouts Work",
  },
  {
    code: "04",
    label: "Earn Pi",
    summary: `Rewards every ${epochEconomyConfig.epochDurationDays} days`,
    detail: `Each ${epochEconomyConfig.epochDurationDays}-day cycle releases up to a quarter of each active pool to confirmed planting and checking work. Claim in Pi Browser. Local tree drives pay from their own pool as each survival stage opens.`,
    actionLabel: "Start Over",
  },
];

export default function HowItWorks() {
  const [activeIndex, setActiveIndex] = React.useState(1);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const handleAdvance = () => {
    setActiveIndex((prev) => (prev + 1) % stages.length);
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (idx + 1) % stages.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (idx - 1 + stages.length) % stages.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = stages.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      setActiveIndex(nextIdx);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const current = stages[activeIndex] ?? stages[0];

  return (
    <DepotCourse id="how-it-works" tone="prose" className="py-10 sm:py-14">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-5xl">
            How a Tree Earns Pi
          </h2>
          <p className="mt-2 max-w-[56ch] text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
            Four simple stages from planting to Pi payout. A tree waits at step
            two until two neighbors confirm it, or trusted community reviewers
            step in after {verificationV2Config.localVerificationWindowDays}{" "}
            days.
          </p>
        </div>

        <button
          type="button"
          onClick={handleAdvance}
          className={cn(depotPrimaryBtnClass, "w-full shrink-0 sm:w-auto")}
        >
          <DepotButtonLabel>
            <span>{current.actionLabel}</span>
            <ArrowRight className="h-4 w-4" />
          </DepotButtonLabel>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Tree journey stages"
        className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {stages.map((stage, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={stage.code}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`depot-tab-${stage.code}`}
              role="tab"
              type="button"
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              aria-controls="depot-roll-window"
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(event) => handleTabKeyDown(event, idx)}
              className={cn(
                "flex min-h-11 items-center gap-2 border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]",
                isActive
                  ? "border-[#0b2d23] bg-[var(--depot-green)] text-[var(--depot-yellow)] dark:border-[var(--depot-yellow)]"
                  : "border-[var(--depot-green)]/30 bg-transparent text-[var(--depot-calico-ink)] hover:border-[var(--depot-green)] dark:border-[#ffd200]/30 dark:text-[var(--depot-prose-ink)] dark:hover:border-[#ffd200]"
              )}
            >
              <span className="depot-display text-lg font-extrabold tabular-nums">
                {stage.code}
              </span>
              <span className="depot-label text-xs font-bold leading-tight">
                {stage.label}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id="depot-roll-window"
        role="tabpanel"
        aria-labelledby={`depot-tab-${current.code}`}
        aria-live="polite"
        className="depot-roll relative h-[var(--depot-course-h)] overflow-hidden border-2 border-[#0b2d23] bg-[var(--depot-green)] text-[var(--depot-on-green)] dark:border-[var(--depot-yellow)]/60"
      >
        <div
          className="depot-roll-track w-full"
          style={{
            transform: `translateY(calc(-${activeIndex} * var(--depot-course-h)))`,
          }}
        >
          {/* Stage 01 */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
                  01 · Plant &amp; Snap
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[var(--depot-on-green)] tabular-nums">
                  {treeLogicConfig.minPlanterPoints} starter points · Up to{" "}
                  {treeLogicConfig.maxNoOfTreeEvidences} live photos
                </p>
              </div>
              <MapPin
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-[var(--depot-yellow)]"
              />
            </div>

            <div className="depot-seam-on-green pt-4">
              <p className="max-w-[60ch] text-sm text-[var(--depot-on-green-muted)]">
                Lock the tree&apos;s spot on the map and take live photos
                showing the tree and its short code. When neighbors confirm the
                planting, your {treeLogicConfig.minPlanterPoints} starter points
                come back plus {operationalPointsConfig.plantingRefill} more.
              </p>
            </div>
          </div>

          {/* Stage 02: signature stalled mid-step seam */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-2 bg-[#09271f] px-4 pt-4 pb-3 sm:px-7">
              <span className="depot-display text-xl font-extrabold text-[#ffd200]/75 sm:text-3xl">
                01 Listed · Waiting for a Neighbor
              </span>
              <span className="depot-label shrink-0 text-xs font-bold text-[#c2d4cb]">
                Stalled Mid-Step
              </span>
            </div>

            <div
              aria-hidden="true"
              className="flex items-center border-y-2 border-[var(--depot-yellow)] bg-[var(--depot-yellow)] px-4 py-1.5 text-[var(--depot-yellow-ink)] sm:px-7"
            >
              <span className="depot-label text-xs font-extrabold tracking-[0.06em]">
                Waiting on a Nearby Check · Find Within{" "}
                {treeLogicConfig.maxVerifierDistance} km · Check Within{" "}
                {verificationV2Config.maxPhysicalVerifyMeters} m
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-3 px-4 py-4 sm:px-7">
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] sm:text-3xl">
                02 · Neighbor Check
              </p>

              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums sm:gap-3">
                <span className="inline-flex items-center gap-1.5 border border-[var(--depot-yellow)] px-2.5 py-1 text-[var(--depot-yellow)]">
                  <Check className="h-3.5 w-3.5" />
                  Check 01 Recorded
                </span>
                <span className="inline-flex items-center gap-1.5 border border-dashed border-[#ffd200]/65 px-2.5 py-1 text-[var(--depot-on-green)]">
                  Check 02 Needed ({treeLogicConfig.minVerifierPoints} pts)
                </span>
                <span className="inline-flex items-center gap-1.5 border border-dashed border-[#c2d4cb]/40 px-2.5 py-1 text-[var(--depot-on-green-muted)]">
                  Slot 03 Tie-Breaker
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[var(--depot-on-green-muted)] tabular-nums">
                {CUTOFF_VERIFICATIONS} matching checks confirm the tree with a
                fresh photo from within{" "}
                {verificationV2Config.maxPhysicalVerifyMeters} m. After{" "}
                {verificationV2Config.localVerificationWindowDays} days without
                them, trusted community reviewers step in.
              </p>
            </div>
          </div>

          {/* Stage 03 */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
                  03 · Tree Confirmed
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[var(--depot-on-green)] tabular-nums">
                  90-day check-in · One-year check-in
                </p>
              </div>
              <ShieldCheck
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-[var(--depot-yellow)]"
              />
            </div>

            <div className="depot-seam-on-green pt-4">
              <p className="max-w-[62ch] text-sm text-[var(--depot-on-green-muted)]">
                Two matching checks confirm the tree and settle your reward
                share. Keep it growing and check in at 90 days and at one year
                so long-term survival counts. Trees planted inside a local tree
                drive earn from that drive&apos;s own pool.
              </p>
            </div>
          </div>

          {/* Stage 04 */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
                  04 · Earn Pi
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[var(--depot-on-green)] tabular-nums">
                  {epochEconomyConfig.epochDurationDays}-day payouts · Rewards
                  from open Pi pools · Claim in Pi Browser
                </p>
              </div>
              <Coins
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-[var(--depot-yellow)]"
              />
            </div>

            <div className="depot-seam-on-green pt-4">
              <p className="max-w-[64ch] text-sm text-[var(--depot-on-green-muted)]">
                Each {epochEconomyConfig.epochDurationDays}-day cycle releases
                up to a quarter of each active pool to confirmed planting and
                checking work. Payouts have fair caps and stay claimable for 90
                days. Local tree drives pay from their own pool as each survival
                stage opens.
              </p>
            </div>
          </div>
        </div>
      </div>

      <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stages.map((stage, idx) => (
          <li
            key={stage.code}
            className={cn(
              "border-t-2 pt-3 transition-colors",
              idx === activeIndex
                ? "border-[var(--depot-green)] dark:border-[var(--depot-yellow)]"
                : "border-[var(--depot-green)]/20 dark:border-[#ffd200]/20"
            )}
          >
            <p className="depot-display text-lg font-bold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)] tabular-nums">
              {stage.code} · {stage.label}
            </p>
            <p className="mt-1 text-xs font-semibold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] tabular-nums">
              {stage.summary}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
              {stage.detail}
            </p>
          </li>
        ))}
      </ol>

      <div className="mt-6 border-t border-dashed border-[var(--depot-green)]/25 pt-4 dark:border-[#ffd200]/25">
        <Link
          href="/docs"
          className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] dark:text-[var(--depot-yellow)]"
        >
          <span>Want the exact rules and payout math? Read the full Docs</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </DepotCourse>
  );
}
