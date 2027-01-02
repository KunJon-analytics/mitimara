import Link from "next/link";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";

import { InfoPopover } from "@/components/app/info-surface";
import { StatusBadge } from "@/components/app/operate-primitives";
import type { TrustTier } from "@/generated/prisma/enums";
import { trustTierConfig } from "@/config/rules";

function formatTrustTier(value: TrustTier): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

type TrustGateProps = {
  title: string;
  description: string;
  trustTier: TrustTier;
  trustScore: number;
  info?: ReactNode;
};

const TrustGate = ({
  title,
  description,
  trustTier,
  trustScore,
  info,
}: TrustGateProps) => {
  const required = trustTierConfig.tiers.STEWARD.minScore;
  const progress = Math.min(100, Math.max(0, Math.round((trustScore / required) * 100)));

  return (
    <section className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5">
      <div className="flex items-start gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
          aria-hidden="true"
        >
          <Lock className="size-5" />
        </span>
        <div className="flex flex-col min-w-0 gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground">
              {title}
            </h2>
            <InfoPopover
              label={`${title} quorum and trust tier rules`}
              title={`${title} rules`}
              align="start"
            >
              {info}
              <p>
                Opens at Steward ({required} Trust Score plus a record of
                accurate checks). Guardian is the highest level. Read the{" "}
                <Link
                  href="/docs/verification-and-survival"
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  trust level rules
                </Link>
                .
              </p>
            </InfoPopover>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
      </div>

      <div className="flex flex-col mt-4 rounded-lg border border-border bg-background p-3 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Your current trust level
          </p>
          <div className="flex items-center gap-2">
            <StatusBadge tone="neutral">
              {formatTrustTier(trustTier)}
            </StatusBadge>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {trustScore}/100
            </span>
          </div>
        </div>
        <div
          role="progressbar"
          aria-label="Progress toward Steward trust level"
          aria-valuemin={0}
          aria-valuemax={required}
          aria-valuenow={Math.min(trustScore, required)}
          className="h-2 w-full overflow-hidden rounded-full border border-border bg-muted"
        >
          <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </section>
  );
};

export default TrustGate;
