import { ArrowRight, Coins, Shield, Trees } from "lucide-react";

import {
  MIN_POLICING_POINTS,
  POLICING_REWARDS,
  STARTER_POINTS,
  TREE_RECOMMENDATION_COST,
  epochEconomyConfig,
  epochShareWeights,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
const honeypotPct = Math.round(verificationV2Config.honeypotRate * 100);
const taxPct = Math.round(localBountyLogicConfig.tax * 100);
const workCapPct = Math.round(epochEconomyConfig.workConcentrationCap * 100);

const cardClass =
  "border-t-2 border-[var(--depot-green)] bg-[var(--depot-calico-band)]/65 p-6 dark:border-[var(--depot-yellow)] dark:bg-[#09271f]/65";
const rowClass =
  "flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4";
const valueClass = "font-bold tabular-nums";

export function PointsSystemExplainer() {
  return (
    <DepotCourse id="how-it-works" tone="prose" className="py-10 sm:py-14">
      <div className="mb-8 max-w-[62ch]">
        <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-5xl">
          How MitiMara&apos;s Three-Ledger Economy Works
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
          Operational Ecosystem Points, Policing Points and Trust Score, and
          Epoch Shares stay on separate ledgers so verified reforestation pays
          out predictably.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Ecosystem Points
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Operational credits, not cash
              </p>
            </div>
            <Trees
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className={rowClass}>
              <dt>Starter balance</dt>
              <dd className={valueClass}>{STARTER_POINTS} pts</dd>
            </div>
            <div className={rowClass}>
              <dt>Base stakes</dt>
              <dd className={valueClass}>
                {`${treeLogicConfig.minPlanterPoints} plant / ${treeLogicConfig.minVerifierPoints} verify / ${trustTierConfig.baseStakes.JURY_VERIFY} jury / ${TREE_RECOMMENDATION_COST} AI rec / ${localBountyLogicConfig.minCreatorPoints} bounty`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Authentic refills</dt>
              <dd className={valueClass}>
                {`+${operationalPointsConfig.plantingRefill} planting / +${operationalPointsConfig.verifyRefill} verify`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Activity soft-cap</dt>
              <dd className={valueClass}>
                {operationalPointsConfig.activitySoftCap} pts
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Rescue refill</dt>
              <dd className={valueClass}>
                {`+${operationalPointsConfig.rescueRefillAmount} pts / ${operationalPointsConfig.rescueRefillCooldownDays}d below ${operationalPointsConfig.rescueRefillAmount} pts`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Legacy Points Exchange</dt>
              <dd className={valueClass}>Sunset at 410 (read-only archive)</dd>
            </div>
          </dl>
        </div>

        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Policing Points
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Oversight, Trust Score, and juries
              </p>
            </div>
            <Shield
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className={rowClass}>
              <dt>File a Tree Report</dt>
              <dd className={valueClass}>
                {MIN_POLICING_POINTS} Policing Point
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Upheld report</dt>
              <dd className={valueClass}>
                {`+${POLICING_REWARDS} Policing Points + ${epochShareWeights.policingReport} POLICING shares`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Dispute Panel</dt>
              <dd className={valueClass}>
                {`${verificationV2Config.disputePanelSize} members · ${verificationV2Config.disputePanelTimeoutHours}h timeout to Admin`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Aligned panelist</dt>
              <dd className={valueClass}>
                {epochShareWeights.disputePanel} POLICING shares
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Honeypot audit rate</dt>
              <dd className={valueClass}>{honeypotPct}%</dd>
            </div>
            <div className={rowClass}>
              <dt>Steward suspension</dt>
              <dd className={valueClass}>
                {`${verificationV2Config.honeypotSuspensionThreshold} fails in 30d → ${verificationV2Config.honeypotSuspensionDays}d`}
              </dd>
            </div>
          </dl>
        </div>

        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Epoch Shares
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                {epochEconomyConfig.epochDurationDays}-day Reward Epochs
              </p>
            </div>
            <Coins
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className={rowClass}>
              <dt>Pot release cap</dt>
              <dd className={valueClass}>
                {`${releasePct}% (min active ${epochEconomyConfig.minActivePotPi} Pi)`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Milestone shares</dt>
              <dd className={valueClass}>
                {`${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d} (plant / 90d / 1y)`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Local verify / jury pass</dt>
              <dd className={valueClass}>
                {`${epochShareWeights.localVerify} / ${epochShareWeights.juryVerify} WORK shares`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Referral milestones</dt>
              <dd className={valueClass}>
                {`${epochShareWeights.referralActivate} / ${epochShareWeights.referral90d} REFERRAL shares (0 on signup)`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Claims</dt>
              <dd className={valueClass}>
                {`${epochEconomyConfig.minClaimPi} Pi min · dust ROLLOVER · ${epochEconomyConfig.claimExpiryDays}d expiry`}
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Share ceilings</dt>
              <dd className={valueClass}>
                {`${epochEconomyConfig.maxPiPerShare.WORK} / ${epochEconomyConfig.maxPiPerShare.POLICING} / ${epochEconomyConfig.maxPiPerShare.REFERRAL} Pi`}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="depot-weave-green mt-8 p-6 text-[var(--depot-on-green)] sm:p-8">
        <p className="depot-label mb-5 text-xs font-bold text-[var(--depot-yellow)]">
          Non-Dilutive {subscriptionConfig.fee} Pi Supporter Perks
        </p>
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <Coins
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-yellow)]"
            />
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                {subscriptionConfig.fee} Pi Token
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Routes 70/5/5/20 to open Revenue Pots
              </p>
            </div>
          </div>

          <ArrowRight
            aria-hidden="true"
            className="hidden h-5 w-5 text-[var(--depot-yellow)] md:block"
          />

          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                +{subscriptionConfig.userPointsPerPi} Points
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Operational Ecosystem Points plus{" "}
                {operationalPointsConfig.supporterDurationDays} days of
                Supporter status
              </p>
            </div>
          </div>

          <ArrowRight
            aria-hidden="true"
            className="hidden h-5 w-5 text-[var(--depot-yellow)] md:block"
          />

          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <Trees
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-yellow)]"
            />
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                {operationalPointsConfig.supporterFreeAiRecs} Free AI Recs
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Mints 0 Epoch Shares
              </p>
            </div>
          </div>
        </div>
        <p className="mt-5 max-w-[70ch] text-xs leading-relaxed text-[var(--depot-on-green-muted)] tabular-nums">
          Creating a Local Bounty costs{" "}
          {localBountyLogicConfig.minCreatorPoints} operational points. Deposits
          route through a {taxPct}% deposit tax to Revenue Pots, then 90% net
          escrow splits 30% / 35% / 35% across planting, 90-day survival, and
          1-year survival. A {workCapPct}% concentration cap applies to WORK
          shares when {epochEconomyConfig.workConcentrationMinEarners} or more
          earners participate.
        </p>
      </div>
    </DepotCourse>
  );
}
