import Link from "next/link";
import { format } from "date-fns";
import { Calendar, Coins, MapPin } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import {
  getLocalBountyCountdown,
  getLocalBountyStatusMeta,
} from "@/lib/app/status-mappers";

export type BountyHunt = {
  id: string;
  title: string;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  startDate: Date;
  endDate: Date;
  totalBounty: number;
  paymentId?: string | null;
  mode?: LocalBountyMode;
};

function formatDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MMM d, yyyy");
}

function getModeLabel(mode?: LocalBountyMode): string {
  return mode === "SURVIVAL_ESCROW" ? "Survival Escrow" : "Quick Planting";
}

export function BountyHuntCard({ bounty }: { bounty: BountyHunt }) {
  const statusInput = {
    startDate: bounty.startDate,
    endDate: bounty.endDate,
    paymentId: bounty.paymentId ?? null,
  };
  const statusMeta = getLocalBountyStatusMeta(statusInput);
  const countdown = getLocalBountyCountdown(statusInput);
  const modeLabel = getModeLabel(bounty.mode);

  return (
    <Link
      href={`/app/local-bounty/${bounty.id}`}
      className="group block h-full rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className="flex h-full flex-col transition-colors group-hover:border-primary/60 group-hover:bg-muted/40">
        <CardHeader className="space-y-2 p-4">
          <div className="flex items-start justify-between gap-2">
            <h2 className="line-clamp-2 font-display text-lg font-bold uppercase leading-tight tracking-[-0.01em] text-card-foreground">
              {bounty.title}
            </h2>
            <StatusBadge tone={statusMeta.tone}>
              {statusMeta.label}
            </StatusBadge>
          </div>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDate(bounty.startDate)} – {formatDate(bounty.endDate)}
          </p>
          <span className="inline-flex w-fit items-center rounded-sm border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold leading-none text-foreground">
            {modeLabel}
          </span>
        </CardHeader>

        <CardContent className="flex-1 space-y-2 p-4 pt-0 text-sm">
          <div className="flex items-start gap-2">
            <MapPin
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium text-foreground">
                Radius{" "}
                <span className="tabular-nums">{bounty.radius} km</span>
              </p>
              <p className="font-mono text-xs tabular-nums text-muted-foreground">
                {bounty.centerLatitude.toFixed(6)},{" "}
                {bounty.centerLongitude.toFixed(6)}
              </p>
            </div>
          </div>
        </CardContent>

        <CardFooter className="mt-auto flex items-center justify-between gap-2 border-t border-border p-4 pt-3">
          <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-2 py-1 font-display text-sm font-bold tabular-nums text-foreground">
            <Coins className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            π {bounty.totalBounty}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {countdown}
          </span>
        </CardFooter>
      </Card>
    </Link>
  );
}
