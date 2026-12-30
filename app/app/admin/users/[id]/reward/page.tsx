import { Suspense } from "react";

import { PageHeader } from "@/components/app/operate-primitives";
import {
  RewardUserContent,
  RewardUserSkeleton,
} from "./components/reward-user-content";

type RewardUserPageParams = {
  params: Promise<{ id: string }>;
};

export default async function RewardUserPage({ params }: RewardUserPageParams) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="User Points Adjustment"
        description="Adjust a User's Ecosystem Points or Policing Points with an audit reason."
        backHref="/app"
        backLabel="Dashboard"
      />
      <Suspense fallback={<RewardUserSkeleton />}>
        <RewardUserContent params={params} />
      </Suspense>
    </div>
  );
}
