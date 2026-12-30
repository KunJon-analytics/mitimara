import { Suspense } from "react";

import { AuthGate } from "@/components/app/auth-gate";
import { PageHeader } from "@/components/app/operate-primitives";
import {
  ExchangeArchiveClient,
  PointExchangeSkeleton,
} from "./_components/exchange-archive-client";

export default function PointExchangeArchivePage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Points Exchange Archive"
        backHref="/app/rewards"
        backLabel="Rewards"
        description="A read-only look back at old Points Exchange records. New Pi rewards pay out through 28-day cycles."
      />
      <Suspense fallback={<PointExchangeSkeleton />}>
        <AuthGate
          title="Sign in to view your exchange archive"
          description="Sign in with Pi Browser to see your old Points Exchange records. This archive is read-only."
          redirect="/app/exchange/ecosystem"
          loadingFallback={<PointExchangeSkeleton />}
        >
          <ExchangeArchiveClient />
        </AuthGate>
      </Suspense>
    </div>
  );
}
