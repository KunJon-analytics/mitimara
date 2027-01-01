import Link from "next/link";
import { Calendar, Coins, MapPin } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { formatDate } from "@/lib/app/format";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import {
  getLocalBountyCountdown,
  getLocalBountyStatusMeta,
} from "@/lib/app/status-mappers";
import { BountyModeBadge } from "./bounty-mode-badge";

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
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
};

export function BountyHuntCard({ bounty }: { bounty: BountyHunt }) {
  const statusInput = {
    startDate: bounty.startDate,
    endDate: bounty.endDate,
    paymentId: bounty.paymentId ?? null,
  };
  const statusMeta = getLocalBountyStatusMeta(statusInput);
  const countdown = getLocalBountyCountdown(statusInput);

  return (
    <Link
      href={`/app/local-bounty/${bounty.id}`}
      className="group block h-full rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className="flex h-full flex-col transition-colors group-hover:border-primary/60 group-hover:bg-muted/40">
        <CardHeader className="flex flex-col p-4 gap-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className="line-clamp-2 font-sans text-lg font-bold leading-tight tracking-[-0.01em] text-card-foreground">
              {bounty.title}
            </h2>
            <StatusBadge tone={statusMeta.tone}>
              {statusMeta.label}
            </StatusBadge>
          </div>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <Calendar className="size-3.5" aria-hidden="true" />
            {formatDate(bounty.startDate, { fallback: "—" })} –{" "}
            {formatDate(bounty.endDate, { fallback: "—" })}
          </p>
          <BountyModeBadge mode={bounty.mode} className="w-fit" />
        </CardHeader>

        <CardContent className="flex flex-col flex-1 p-4 pt-0 text-sm gap-2">
          <div className="flex items-start gap-2">
            <MapPin
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="flex flex-col min-w-0 gap-0.5">
              <p className="font-medium text-foreground">
                {bounty.boundaryGeoJson ? (
                  "Hex territory"
                ) : (
                  <>
                    Radius{" "}
                    <span className="tabular-nums">{bounty.radius} km</span>
                  </>
                )}
              </p>
              <p className="font-mono text-xs tabular-nums text-muted-foreground">
                {bounty.centerLatitude.toFixed(6)},{" "}
                {bounty.centerLongitude.toFixed(6)}
              </p>
            </div>
          </div>
        </CardContent>

        <CardFooter className="mt-auto flex items-center justify-between gap-2 border-t border-border p-4 pt-3">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-1 font-sans text-sm font-bold tabular-nums text-foreground">
            <Coins className="size-3.5 text-muted-foreground" aria-hidden="true" />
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
