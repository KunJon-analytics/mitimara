"use client";

import * as React from "react";
import { ArrowRight, Check, MapPin, ShieldCheck, Coins } from "lucide-react";

import {
  CUTOFF_VERIFICATIONS,
  epochEconomyConfig,
  epochShareWeights,
  getVerificationQuorum,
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

const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
const workConcentrationPct = Math.round(
  epochEconomyConfig.workConcentrationCap * 100,
);
const juryQuorum = getVerificationQuorum(
  verificationV2Config.juryQuorumMaxVerifications,
);
const maxPiPerShare = epochEconomyConfig.maxPiPerShare;

type CourseStage = {
  code: string;
  label: string;
  summary: string;
  meta: string;
  detail: string;
  actionLabel: string;
};

const stages: CourseStage[] = [
  {
    code: "01",
    label: "Plant & Tag",
    summary: `Stake ${treeLogicConfig.minPlanterPoints} Operational Points`,
    meta: `Locked GPS · Up to ${treeLogicConfig.maxNoOfTreeEvidences} Evidence Items`,
    detail: `Plant a real Tree, lock its GPS pin, upload up to ${treeLogicConfig.maxNoOfTreeEvidences} photo or YouTube Tree Evidence items showing its 6-character Tree Code, and open the PLANTING Milestone. Authentic milestones refund the stake and add +${operationalPointsConfig.plantingRefill} operational points.`,
    actionLabel: "Advance to Local Verification",
  },
  {
    code: "02",
    label: "Local Verify",
    summary: `1 of ${treeLogicConfig.maxNoOfTreeVerifications} Verified · Halted Mid-Step`,
    meta: `Within ${verificationV2Config.maxPhysicalVerifyMeters} m · Needs ${CUTOFF_VERIFICATIONS} Matching Verifications`,
    detail: `Nearby Users within ${treeLogicConfig.maxVerifierDistance} km discover the Tree and inspect it from within ${verificationV2Config.maxPhysicalVerifyMeters} m using a fresh photo, staking ${treeLogicConfig.minVerifierPoints} operational points. After ${verificationV2Config.localVerificationWindowDays} days without local quorum, it escalates to a blind Steward Jury (${juryQuorum} of ${verificationV2Config.juryQuorumMaxVerifications}).`,
    actionLabel: "Resolve Quorum",
  },
  {
    code: "03",
    label: "Verified 2 of 3",
    summary: `+${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d} Epoch Shares`,
    meta: `Local Verify ${epochShareWeights.localVerify} · Jury ${epochShareWeights.juryVerify} · Honeypot ${epochShareWeights.honeypotPass}`,
    detail: `Authentic milestones earn non-transferable Epoch Shares: ${epochShareWeights.planting} at PLANTING, ${epochShareWeights.survival90d} at 90-day survival, and ${epochShareWeights.survival365d} at 1-year survival. Aligned local verifiers earn ${epochShareWeights.localVerify} shares; Steward Jury and honeypot passes earn ${epochShareWeights.juryVerify}. Local Bounty Trees earn Survival Escrow tranches instead of open-world WORK shares.`,
    actionLabel: "Advance to Reward Epoch",
  },
  {
    code: "04",
    label: "Reward Epoch",
    summary: `${epochEconomyConfig.epochDurationDays}-Day Cycle · ${releasePct}% Pot Cap`,
    meta: `π ${maxPiPerShare.WORK} / ${maxPiPerShare.POLICING} / ${maxPiPerShare.REFERRAL} per Share Cap`,
    detail: `Each ${epochEconomyConfig.epochDurationDays}-day Reward Epoch budgets up to ${releasePct}% of each active Revenue Pot (minimum ${epochEconomyConfig.minActivePotPi} Pi pot). Payouts start at ${epochEconomyConfig.minClaimPi} Pi, expire after ${epochEconomyConfig.claimExpiryDays} days, and dust rolls over. WORK caps any single User at ${workConcentrationPct}% when ${epochEconomyConfig.workConcentrationMinEarners}+ earners hold shares.`,
    actionLabel: "Restart Roll",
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
            Four stages from planting to Pi payout. Pending Trees halt mid-step
            until nearby Users complete the {CUTOFF_VERIFICATIONS}-of-
            {treeLogicConfig.maxNoOfTreeVerifications} Local Verification
            Quorum or the Tree escalates to a blind Steward Jury.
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
        aria-label="Verification roll stages"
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
                  01 · Plant &amp; Tag
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[var(--depot-on-green)] tabular-nums">
                  Stake {treeLogicConfig.minPlanterPoints} Operational Points ·
                  Up to {treeLogicConfig.maxNoOfTreeEvidences} Evidence Items
                </p>
              </div>
              <MapPin
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-[var(--depot-yellow)]"
              />
            </div>

            <div className="depot-seam-on-green pt-4">
              <p className="max-w-[60ch] text-sm text-[var(--depot-on-green-muted)]">
                GPS coordinates lock the Tree on the public map. Posting live
                photo or video Tree Evidence reveals its 6-character Tree Code
                so nearby Users can inspect it. Authentic milestones refund the
                stake and add +{operationalPointsConfig.plantingRefill}{" "}
                operational points.
              </p>
            </div>
          </div>

          {/* Stage 02 — signature stalled mid-step seam */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-2 bg-[#09271f] px-4 pt-4 pb-3 sm:px-7">
              <span className="depot-display text-xl font-extrabold text-[#ffd200]/75 sm:text-3xl">
                01 Listed · 1 of {treeLogicConfig.maxNoOfTreeVerifications}{" "}
                Verified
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
                Pending Quorum · Discover Within{" "}
                {treeLogicConfig.maxVerifierDistance} km · Inspect Within{" "}
                {verificationV2Config.maxPhysicalVerifyMeters} m
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-3 px-4 py-4 sm:px-7">
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] sm:text-3xl">
                02 · {CUTOFF_VERIFICATIONS} of{" "}
                {treeLogicConfig.maxNoOfTreeVerifications} Local Verification
                Quorum
              </p>

              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums sm:gap-3">
                <span className="inline-flex items-center gap-1.5 border border-[var(--depot-yellow)] px-2.5 py-1 text-[var(--depot-yellow)]">
                  <Check className="h-3.5 w-3.5" />
                  Verification 01 Recorded
                </span>
                <span className="inline-flex items-center gap-1.5 border border-dashed border-[#ffd200]/65 px-2.5 py-1 text-[var(--depot-on-green)]">
                  Verification 02 Needed ({treeLogicConfig.minVerifierPoints}{" "}
                  pts stake)
                </span>
                <span className="inline-flex items-center gap-1.5 border border-dashed border-[#c2d4cb]/40 px-2.5 py-1 text-[var(--depot-on-green-muted)]">
                  Slot 03 Tie-Breaker
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[var(--depot-on-green-muted)] tabular-nums">
                Fresh photo required within{" "}
                {verificationV2Config.maxPhysicalVerifyMeters} m. After{" "}
                {verificationV2Config.localVerificationWindowDays} days
                without quorum, blind Steward Jury review requires {juryQuorum}{" "}
                of {verificationV2Config.juryQuorumMaxVerifications}.
              </p>
            </div>
          </div>

          {/* Stage 03 */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
                  03 · Verified {CUTOFF_VERIFICATIONS} of{" "}
                  {treeLogicConfig.maxNoOfTreeVerifications}
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[var(--depot-on-green)] tabular-nums">
                  +{epochShareWeights.planting} Planting · +
                  {epochShareWeights.survival90d} 90-Day · +
                  {epochShareWeights.survival365d} 1-Year Epoch Shares
                </p>
              </div>
              <ShieldCheck
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-[var(--depot-yellow)]"
              />
            </div>

            <div className="depot-seam-on-green pt-4">
              <p className="max-w-[62ch] text-sm text-[var(--depot-on-green-muted)]">
                Quorum settles the milestone: authentic planters and aligned
                verifiers keep their stake plus small operational refills, and
                earn Epoch Shares ({epochShareWeights.localVerify} local
                verify, {epochShareWeights.juryVerify} jury or honeypot).
                Fake milestones forfeit stakes. Local Bounty Trees earn
                Survival Escrow tranches instead of WORK shares.
              </p>
            </div>
          </div>

          {/* Stage 04 */}
          <div className="depot-weave-green flex h-[var(--depot-course-h)] flex-col justify-between p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
                  04 · {epochEconomyConfig.epochDurationDays}-Day Reward Epoch
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[var(--depot-on-green)] tabular-nums">
                  Up to {releasePct}% of Active Revenue Pots · π{" "}
                  {maxPiPerShare.WORK} / {maxPiPerShare.POLICING} /{" "}
                  {maxPiPerShare.REFERRAL} per Share Caps
                </p>
              </div>
              <Coins
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-[var(--depot-yellow)]"
              />
            </div>

            <div className="depot-seam-on-green pt-4">
              <p className="max-w-[64ch] text-sm text-[var(--depot-on-green-muted)]">
                Each {epochEconomyConfig.epochDurationDays}-day Epoch budgets
                up to {releasePct}% of each active pool (minimum{" "}
                {epochEconomyConfig.minActivePotPi} Pi pot). Payouts of at
                least {epochEconomyConfig.minClaimPi} Pi are claimable for{" "}
                {epochEconomyConfig.claimExpiryDays} days; dust rolls over to
                the next Epoch. WORK caps any single User at{" "}
                {workConcentrationPct}% when{" "}
                {epochEconomyConfig.workConcentrationMinEarners}+ earners hold
                shares.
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
    </DepotCourse>
  );
}
