import { format } from "date-fns";
import { Calendar, Coins, MapPin } from "lucide-react";

import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";

type GeneralInfoProps = { localHunt: GetBountyHuntDetail };

function formatDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MMM d, yyyy");
}

export function GeneralInfo({ localHunt }: GeneralInfoProps) {
  if (!localHunt) {
    return null;
  }

  return (
    <div className="space-y-4">
      <p className="break-words text-sm leading-relaxed text-muted-foreground">
        {localHunt.description?.trim() ||
          "No description provided for this Local Bounty."}
      </p>

      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-background p-3">
          <MapPin
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Location
            </dt>
            <dd className="mt-1 break-words font-mono text-xs tabular-nums text-foreground">
              {localHunt.centerLatitude.toFixed(6)},{" "}
              {localHunt.centerLongitude.toFixed(6)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              Radius: {localHunt.radius} km
            </dd>
            {localHunt.location ? (
              <dd className="mt-0.5 break-words text-xs text-muted-foreground">
                {localHunt.location}
              </dd>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-background p-3">
          <Calendar
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Dates
            </dt>
            <dd className="mt-1 text-xs tabular-nums text-foreground">
              {formatDate(localHunt.startDate)} –{" "}
              {formatDate(localHunt.endDate)}
            </dd>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-sm border border-border bg-background p-3 sm:col-span-2">
          <Coins
            className="h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <div className="min-w-0">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Total Bounty
              </dt>
              <dd className="mt-0.5 text-xs text-muted-foreground">
                Pi pool for this Local Bounty
              </dd>
            </div>
            <dd className="shrink-0 text-right font-display text-2xl font-extrabold tabular-nums text-foreground">
              π {localHunt.totalBounty}
            </dd>
          </div>
        </div>
      </dl>
    </div>
  );
}
