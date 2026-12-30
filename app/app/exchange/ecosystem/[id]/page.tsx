import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Calendar, Coins, ExternalLink, RefreshCw } from "lucide-react";
import Link from "next/link";

import {
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/app/format";
import { getExchangeDetails } from "@/lib/queries";
import { getExchangeStatusMeta } from "@/lib/app/status-mappers";

const EXCHANGE_TYPE_LABELS: Record<string, string> = {
  PLANTER_VERIFIER: "Planting & Tree Verification",
  REFERRAL: "Referral Earnings",
};

async function ExchangeDetailContent({ id }: { id: string }) {
  const exchange = await getExchangeDetails(id);

  if (!exchange) {
    notFound();
  }

  const statusMeta = getExchangeStatusMeta(exchange.status);
  const typeLabel =
    EXCHANGE_TYPE_LABELS[exchange.type] ?? String(exchange.type);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
            Points Exchange Summary
          </CardTitle>
          <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
        </div>
        <p className="text-sm text-muted-foreground">
          {statusMeta.description}
        </p>
      </CardHeader>
      <CardContent>
        <dl className="divide-y divide-border">
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-sm font-semibold text-foreground">Amount</dt>
            <dd className="font-sans text-lg font-bold tabular-nums text-foreground">
              π {exchange.amount.toFixed(2)}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-sm font-semibold text-foreground">
              Ecosystem Points Traded
            </dt>
            <dd className="tabular-nums text-foreground">
              {exchange.pointsTraded} Ecosystem Points
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-sm font-semibold text-foreground">Type</dt>
            <dd className="text-foreground">{typeLabel}</dd>
          </div>
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Calendar className="size-4 text-muted-foreground" aria-hidden="true" />
              Initiated
            </dt>
            <dd className="tabular-nums text-foreground">
              {formatDateTime(exchange.createdAt, { fallback: "Unavailable" })}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <RefreshCw className="size-4 text-muted-foreground" aria-hidden="true" />
              Previous Exchange
            </dt>
            <dd className="tabular-nums text-foreground">
              {formatDateTime(exchange.lastExchange, { fallback: "Unavailable" })}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Coins className="size-4 text-muted-foreground" aria-hidden="true" />
              Pi Payment
            </dt>
            <dd className="text-foreground">
              {exchange.piTransactionLink ? (
                <Link
                  href={exchange.piTransactionLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  View on Pi Explorer
                  <ExternalLink className="size-4" aria-hidden="true" />
                </Link>
              ) : (
                <span className="text-sm text-muted-foreground">
                  No Pi Payment has been created yet.
                </span>
              )}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export default async function ExchangeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = (await params).id;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Points Exchange Details"
        backHref="/app/exchange/ecosystem"
        backLabel="Points Exchange"
      />
      <Suspense fallback={<ExchangeDetailSkeleton />}>
        <ExchangeDetailContent id={id} />
      </Suspense>
    </div>
  );
}

function ExchangeDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Points Exchange details"
      className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4"
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-6 w-56 rounded-md" />
        <Skeleton className="h-6 w-24 rounded-md" />
      </div>
      <Skeleton className="h-4 w-72 max-w-full rounded-md" />
      <div className="flex flex-col pt-2 gap-3">
        <Skeleton className="h-5 w-full rounded-md" />
        <Skeleton className="h-5 w-full rounded-md" />
        <Skeleton className="h-5 w-full rounded-md" />
        <Skeleton className="h-5 w-2/3 rounded-md" />
      </div>
    </div>
  );
}
